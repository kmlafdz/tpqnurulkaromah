import React, { useEffect, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, MessageSquareText, Send, Trash2, X } from '@/components/VadivamIcons';

export interface StudentNote {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  teacherId: string;
  teacherName: string;
  category: string;
  title: string;
  note: string;
  createdAt: string;
}

interface StudentNotesModalProps {
  student: { id: string; name: string; className: string } | null;
  teacherDisplayName: string;
  onClose: () => void;
}

const NOTE_CATEGORIES = ['Perkembangan Belajar', 'Hafalan & Bacaan', 'Sikap & Akhlak', 'Pesan Orang Tua'];

export default function StudentNotesModal({
  student,
  teacherDisplayName,
  onClose,
}: StudentNotesModalProps) {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const [notes, setNotes] = useState<StudentNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState(NOTE_CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!student) return;
    setLoading(true);
    const q = query(collection(db, 'student_notes'), where('studentId', '==', student.id));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: StudentNote[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<StudentNote, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setNotes(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [student]);

  if (!student) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) {
      showAlert('Catatan Kosong', 'Tuliskan isi catatan untuk santri terlebih dahulu.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const id = `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload: Omit<StudentNote, 'id'> = {
        studentId: student.id,
        studentName: student.name,
        className: student.className,
        teacherId: userData?.username || 'guru',
        teacherName: teacherDisplayName || userData?.username || 'Ustadz/ah',
        category,
        title: title.trim() || category,
        note: noteText.trim(),
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'student_notes', id), payload);
      void sendPushNotification({
        title: `Catatan Guru: ${payload.title}`,
        body: payload.note || 'Ada catatan baru untuk ananda.',
        category: 'Catatan',
        targetUsername: student.id,
      });
      setTitle('');
      setNoteText('');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menyimpan catatan santri.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (n: StudentNote) => {
    const ok = await showConfirm('Hapus Catatan?', 'Catatan ini akan dihapus dari beranda wali santri.', {
      confirmText: 'Hapus',
      isDestructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'student_notes', n.id));
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menghapus catatan.', 'error');
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#2E0B85] to-[#5A29D6] text-white flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm md:text-base truncate">
                Catatan Guru — {student.name}
              </h3>
              <p className="text-[11px] text-purple-200 truncate">
                NIS: {student.id} • Akan langsung tampil di Beranda Orang Tua
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          <form onSubmit={handleSubmit} className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Kategori Catatan</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                >
                  {NOTE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Judul Singkat (Opsional)</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Progres Iqro Jilid 3"
                  className="h-9 bg-white text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-700">Isi Catatan</Label>
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Tulis catatan perkembangan, hafalan, atau pesan untuk orang tua..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white font-semibold gap-1.5 text-xs cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Kirim Catatan
              </Button>
            </div>
          </form>

          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold text-slate-600 uppercase tracking-wider">
              Riwayat Catatan ({notes.length})
            </h4>
            {loading ? (
              <div className="flex items-center justify-center py-6 text-slate-400 gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-[#5A29D6]" />
                Memuat catatan...
              </div>
            ) : notes.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                Belum ada catatan yang dikirim untuk santri ini.
              </div>
            ) : (
              notes.map((n) => (
                <div
                  key={n.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-violet-50 text-[#5A29D6]">
                        {n.category}
                      </span>
                      <span className="text-xs font-extrabold text-slate-800">{n.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(n)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                      title="Hapus catatan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                    {n.note}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Oleh {n.teacherName} •{' '}
                    {new Date(n.createdAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
