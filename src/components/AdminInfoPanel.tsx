import React, { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Loader2, Megaphone, Send, Trash2 } from 'lucide-react';

export interface AdminAnnouncement {
  id: string;
  title: string;
  content: string;
  priority: 'normal' | 'penting';
  createdBy: string;
  createdAt: string;
}

export default function AdminInfoPanel() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const [items, setItems] = useState<AdminAnnouncement[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<'normal' | 'penting'>('normal');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'admin_announcements'), (snap) => {
      const list: AdminAnnouncement[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<AdminAnnouncement, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setItems(list);
    });
    return () => unsub();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      showAlert('Data Belum Lengkap', 'Isi judul dan isi informasi terlebih dahulu.', 'warning');
      return;
    }
    setSending(true);
    try {
      const id = `info_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload: Omit<AdminAnnouncement, 'id'> = {
        title: title.trim(),
        content: content.trim(),
        priority,
        createdBy: userData?.username || 'Admin TPQ',
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'admin_announcements', id), payload);

      void sendPushNotification({
        title: priority === 'penting' ? `Pengumuman Penting: ${payload.title}` : `Informasi TPQ: ${payload.title}`,
        body: payload.content,
        category: 'Pengumuman',
        targetRole: 'parent',
      });

      setTitle('');
      setContent('');
      setPriority('normal');
      showAlert('Berhasil Dikirim', 'Informasi sudah tampil di Beranda Wali Santri dan notifikasi telah dikirim.', 'success');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Terjadi kesalahan saat mengirim informasi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (item: AdminAnnouncement) => {
    const ok = await showConfirm(
      'Hapus Informasi?',
      `Informasi "${item.title}" akan dihapus dari Beranda Wali Santri.`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'admin_announcements', item.id));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
      <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
        <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-violet-100 text-[#5A29D6] flex items-center justify-center">
            <Megaphone className="w-4 h-4" />
          </span>
          Kirim Informasi &amp; Pengumuman ke Beranda Wali
        </CardTitle>
        <p className="text-xs text-muted-foreground font-medium mt-0.5">
          Informasi yang dikirim tampil langsung di atas Catatan Guru pada Beranda Wali Santri serta mengirim notifikasi push.
        </p>
      </CardHeader>

      <CardContent className="px-0 pt-5 pb-0 space-y-5">
        <form onSubmit={handlePublish} className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Judul informasi / pengumuman..."
                className="bg-white"
              />
            </div>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'normal' | 'penting')}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
            >
              <option value="normal">Prioritas: Informasi Biasa</option>
              <option value="penting">Prioritas: Penting</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Tulis isi informasi atau pengumuman untuk seluruh wali santri..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={sending}
              className="bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-bold gap-1.5 cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Kirim Informasi &amp; Notifikasi
            </Button>
          </div>
        </form>

        {items.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Informasi Aktif ({items.length})
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {items.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-2xl border flex items-start justify-between gap-3 ${
                    item.priority === 'penting'
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-violet-50/50 border-violet-100'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                          item.priority === 'penting'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-violet-100 text-[#5A29D6]'
                        }`}
                      >
                        {item.priority === 'penting' ? 'Penting' : 'Informasi'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(item.createdAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 mt-1">{item.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">{item.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer shrink-0"
                    title="Hapus informasi"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
