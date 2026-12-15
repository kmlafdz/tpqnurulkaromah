import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { compressQuestionImage } from '@/lib/examTypes';
import {
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  Users,
  X,
} from '@/components/VadivamIcons';

export interface ClassGroupMessage {
  id: string;
  className: string;
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'student' | 'admin';
  text: string;
  imageDataUrl?: string;
  createdAt: string;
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
  /** Optional override when embedded inside Pesan.tsx for teachers */
  showHeader?: boolean;
  myDisplayNameOverride?: string;
}

export default function ClassGroupChat({
  showHeader = true,
  myDisplayNameOverride,
}: ClassGroupChatProps) {
  const { userData } = useAuthStore();
  const { showConfirm, showAlert } = useAlertConfirm();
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  // 2. Real-time listener for class_group_messages scoped to this class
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

  // Auto-scroll to bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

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
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'class_group_messages', id), payload);
      setMessageInput('');
      setPendingImage(null);

      // Notify teacher & student accounts in this class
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

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 bg-[#F1F0F7]">
        <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
        <p className="text-xs font-medium">Memuat grup kelas...</p>
      </div>
    );
  }

  if (!className) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 space-y-2 bg-[#F1F0F7]">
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
      {showHeader && (
        <header className="bg-gradient-to-r from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white px-4 pt-notch md:pt-3 pb-3 flex items-center gap-3 shrink-0 shadow-sm z-10">
          <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-emerald-300" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-extrabold text-sm md:text-base leading-tight truncate">
              Grup {className}
            </h1>
            <p className="text-[11px] text-purple-200 truncate">
              {teacherName ? `Pembimbing: ${teacherName}` : 'Grup Belajar Guru & Santri'}
            </p>
          </div>
        </header>
      )}

      {!showHeader && (
        <div className="bg-white/95 border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2 shrink-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 truncate">Grup {className} (Guru &amp; Santri)</p>
              <p className="text-[10px] text-slate-500 truncate">Khusus diskusi belajar santri {className}</p>
            </div>
          </div>
        </div>
      )}

      {/* Wallpaper + Messages */}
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
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
              <div className="w-12 h-12 rounded-full bg-white/90 text-[#5A29D6] flex items-center justify-center shadow-xs">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="font-bold text-sm text-slate-800 bg-white/85 px-3 py-1 rounded-full">
                Belum ada pesan di Grup {className}
              </p>
              <p className="text-xs text-slate-600 max-w-xs bg-white/75 px-3 py-1.5 rounded-xl">
                Ruang diskusi khusus antara guru dan santri {className}.
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isMine = msg.senderId === currentId;
              const isTeacherMsg = msg.senderRole === 'teacher';
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const dayLabel = formatDayLabel(msg.createdAt);
              const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
              const showDateDivider = dayLabel !== prevDayLabel;
              const showSenderHeader = !isMine && (!prevMsg || prevMsg.senderId !== msg.senderId || showDateDivider);

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && dayLabel && (
                    <div className="flex justify-center my-2">
                      <span className="text-[10px] font-bold text-slate-500 bg-white/85 px-3 py-1 rounded-full border border-slate-200/80 shadow-2xs">
                        {dayLabel}
                      </span>
                    </div>
                  )}

                  <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 shadow-2xs ${
                        isMine
                          ? 'bg-[#5A29D6] text-white rounded-br-xs'
                          : isTeacherMsg
                            ? 'bg-emerald-50 text-slate-800 border border-emerald-200 rounded-bl-xs'
                            : 'bg-white text-slate-800 border border-slate-200/70 rounded-bl-xs'
                      }`}
                    >
                      {showSenderHeader && (
                        <div className="flex items-center gap-1.5 mb-1">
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
                                : 'bg-purple-100 text-[#5A29D6]'
                            }`}
                          >
                            {isTeacherMsg ? 'Guru' : 'Santri'}
                          </span>
                        </div>
                      )}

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
                        {(isMine || currentRole === 'teacher' || currentRole === 'admin') && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg)}
                            className={`opacity-70 hover:opacity-100 cursor-pointer ${
                              isMine ? 'text-purple-200 hover:text-white' : 'text-slate-400 hover:text-rose-600'
                            }`}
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
          placeholder={`Tulis pesan ke Grup ${className}...`}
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
