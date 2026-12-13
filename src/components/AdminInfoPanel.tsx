import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  BellRing,
  CalendarClock,
  Check,
  Loader2,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Repeat,
  Search,
  Send,
  Trash2,
  Users,
} from '@/components/VadivamIcons';

export interface AdminAnnouncement {
  id: string;
  title: string;
  content: string;
  priority: 'normal' | 'penting';
  createdBy: string;
  createdAt: string;
}

type TargetType = 'all' | 'parent' | 'teacher' | 'specific';
type ScheduleMode = 'now' | 'once_scheduled' | 'daily' | 'weekly' | 'monthly';

interface CustomNotificationSchedule {
  id: string;
  title: string;
  body: string;
  targetType: TargetType;
  targetUsernames?: string[];
  scheduleMode: Exclude<ScheduleMode, 'now'>;
  scheduledDate?: string; // YYYY-MM-DD (for once_scheduled)
  timeWib: string; // HH:mm
  dayOfWeek?: number; // 0=Minggu..6=Sabtu (for weekly)
  dayOfMonth?: number; // 1..31 (for monthly)
  active: boolean;
  lastSentDate?: string;
  createdBy: string;
  createdAt: string;
}

interface RecipientOption {
  username: string;
  label: string;
  role: 'parent' | 'teacher' | 'admin';
  subLabel?: string;
}

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function AdminInfoPanel() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const [activeTab, setActiveTab] = useState<'info' | 'notif'>('info');

  // ── Tab 1: Beranda Announcements ──
  const [items, setItems] = useState<AdminAnnouncement[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<'normal' | 'penting'>('normal');
  const [sending, setSending] = useState(false);

  // ── Tab 2: Custom & Scheduled Push Notifications ──
  const [schedules, setSchedules] = useState<CustomNotificationSchedule[]>([]);
  const [recipients, setRecipients] = useState<RecipientOption[]>([]);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [targetType, setTargetType] = useState<TargetType>('all');
  const [selectedUsernames, setSelectedUsernames] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('now');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [timeWib, setTimeWib] = useState('08:00');
  const [dayOfWeek, setDayOfWeek] = useState<number>(1);
  const [dayOfMonth, setDayOfMonth] = useState<number>(1);
  const [submittingNotif, setSubmittingNotif] = useState(false);

  useEffect(() => {
    const unsubInfo = onSnapshot(collection(db, 'admin_announcements'), (snap) => {
      const list: AdminAnnouncement[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<AdminAnnouncement, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setItems(list);
    });

    const unsubSched = onSnapshot(collection(db, 'custom_notifications'), (snap) => {
      const list: CustomNotificationSchedule[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<CustomNotificationSchedule, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setSchedules(list);
    });

    return () => {
      unsubInfo();
      unsubSched();
    };
  }, []);

  useEffect(() => {
    Promise.all([getDocs(collection(db, 'students')), getDocs(collection(db, 'teachers'))])
      .then(([stuSnap, teaSnap]) => {
        const list: RecipientOption[] = [];
        teaSnap.forEach((d) => {
          const data = d.data();
          list.push({
            username: d.id,
            label: data?.name || d.id,
            role: 'teacher',
            subLabel: data?.className ? `Guru • ${data.className}` : 'Guru',
          });
        });
        stuSnap.forEach((d) => {
          const data = d.data();
          const parentName =
            data?.parentName || data?.fatherName || data?.motherName || `Wali ${data?.name || d.id}`;
          list.push({
            username: d.id,
            label: `${parentName} (Wali ${data?.name || d.id})`,
            role: 'parent',
            subLabel: data?.className ? `Kelas ${data.className} • NIS ${d.id}` : `NIS ${d.id}`,
          });
        });
        list.sort((a, b) => a.label.localeCompare(b.label));
        setRecipients(list);
      })
      .catch(() => {});
  }, []);

  const filteredRecipients = useMemo(() => {
    if (!userSearch.trim()) return recipients.slice(0, 30);
    const q = userSearch.toLowerCase();
    return recipients
      .filter(
        (r) =>
          r.label.toLowerCase().includes(q) ||
          r.username.toLowerCase().includes(q) ||
          (r.subLabel || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [recipients, userSearch]);

  const handlePublishInfo = async (e: React.FormEvent) => {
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
        title:
          priority === 'penting'
            ? `Pengumuman Penting: ${payload.title}`
            : `Informasi TPQ: ${payload.title}`,
        body: payload.content,
        category: 'Pengumuman',
        targetRole: 'parent',
      });

      setTitle('');
      setContent('');
      setPriority('normal');
      showAlert(
        'Berhasil Dikirim',
        'Informasi sudah tampil di Beranda Wali Santri dan notifikasi telah dikirim.',
        'success'
      );
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Terjadi kesalahan saat mengirim informasi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteInfo = async (item: AdminAnnouncement) => {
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

  const toggleRecipient = (username: string) => {
    setSelectedUsernames((prev) =>
      prev.includes(username) ? prev.filter((u) => u !== username) : [...prev, username]
    );
  };

  const handleSubmitCustomNotif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) {
      showAlert('Data Belum Lengkap', 'Isi judul dan isi notifikasi terlebih dahulu.', 'warning');
      return;
    }
    if (targetType === 'specific' && selectedUsernames.length === 0) {
      showAlert('Penerima Kosong', 'Pilih minimal 1 user tujuan notifikasi.', 'warning');
      return;
    }

    setSubmittingNotif(true);
    try {
      if (scheduleMode === 'now') {
        await sendPushNotification({
          title: notifTitle.trim(),
          body: notifBody.trim(),
          category: 'Pengumuman',
          ...(targetType === 'parent' ? { targetRole: 'parent' } : {}),
          ...(targetType === 'teacher' ? { targetRole: 'teacher' } : {}),
          ...(targetType === 'specific' ? { targetUsernames: selectedUsernames } : {}),
        });
        setNotifTitle('');
        setNotifBody('');
        showAlert('Notifikasi Terkirim', 'Push notification berhasil dikirim ke target penerima.', 'success');
      } else {
        const id = `cnotif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const payload: Omit<CustomNotificationSchedule, 'id'> = {
          title: notifTitle.trim(),
          body: notifBody.trim(),
          targetType,
          ...(targetType === 'specific' ? { targetUsernames: selectedUsernames } : {}),
          scheduleMode,
          ...(scheduleMode === 'once_scheduled' ? { scheduledDate } : {}),
          timeWib,
          ...(scheduleMode === 'weekly' ? { dayOfWeek } : {}),
          ...(scheduleMode === 'monthly' ? { dayOfMonth } : {}),
          active: true,
          createdBy: userData?.username || 'Admin TPQ',
          createdAt: new Date().toISOString(),
        };
        await setDoc(doc(db, 'custom_notifications', id), payload);
        setNotifTitle('');
        setNotifBody('');
        showAlert(
          'Jadwal Tersimpan',
          'Notifikasi terjadwal/berulang berhasil disimpan dan akan dikirim otomatis sesuai jadwal WIB.',
          'success'
        );
      }
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Terjadi kesalahan saat memproses notifikasi.', 'error');
    } finally {
      setSubmittingNotif(false);
    }
  };

  const toggleScheduleActive = async (item: CustomNotificationSchedule) => {
    try {
      await updateDoc(doc(db, 'custom_notifications', item.id), {
        active: !item.active,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteSchedule = async (item: CustomNotificationSchedule) => {
    const ok = await showConfirm(
      'Hapus Jadwal Notifikasi?',
      `Jadwal "${item.title}" akan dihapus.`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'custom_notifications', item.id));
    } catch (err) {
      console.error(err);
    }
  };

  const formatScheduleLabel = (s: CustomNotificationSchedule): string => {
    if (s.scheduleMode === 'once_scheduled') return `Sekali: ${s.scheduledDate} pukul ${s.timeWib} WIB`;
    if (s.scheduleMode === 'daily') return `Setiap hari pukul ${s.timeWib} WIB`;
    if (s.scheduleMode === 'weekly')
      return `Setiap hari ${DAY_NAMES[s.dayOfWeek ?? 1]} pukul ${s.timeWib} WIB`;
    return `Setiap tanggal ${s.dayOfMonth ?? 1} pukul ${s.timeWib} WIB`;
  };

  const formatTargetLabel = (s: CustomNotificationSchedule): string => {
    if (s.targetType === 'all') return 'Semua User';
    if (s.targetType === 'parent') return 'Semua Wali Santri';
    if (s.targetType === 'teacher') return 'Semua Guru';
    return `${s.targetUsernames?.length || 0} User Tertentu`;
  };

  return (
    <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
      <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-violet-100 text-[#5A29D6] flex items-center justify-center">
                {activeTab === 'info' ? (
                  <Megaphone className="w-4 h-4" />
                ) : (
                  <BellRing className="w-4 h-4" />
                )}
              </span>
              {activeTab === 'info'
                ? 'Informasi & Pengumuman Beranda Wali'
                : 'Notifikasi Push Custom & Terjadwal'}
            </CardTitle>
            <p className="text-xs text-muted-foreground font-medium mt-0.5">
              {activeTab === 'info'
                ? 'Tampil langsung di atas Catatan Guru pada Beranda Wali Santri serta mengirim notifikasi push.'
                : 'Kirim notifikasi sekali kirim, terjadwal, atau berulang ke semua user maupun user tertentu.'}
            </p>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'info' ? 'bg-white text-[#5A29D6] shadow-xs' : 'text-slate-600'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              Info Beranda
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notif')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'notif' ? 'bg-white text-[#5A29D6] shadow-xs' : 'text-slate-600'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Notifikasi Custom
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-0 pt-5 pb-0 space-y-5">
        {activeTab === 'info' ? (
          <>
            <form
              onSubmit={handlePublishInfo}
              className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100"
            >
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
                        <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">
                          {item.content}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteInfo(item)}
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
          </>
        ) : (
          <>
            <form
              onSubmit={handleSubmitCustomNotif}
              className="space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-100"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">Judul Notifikasi *</Label>
                  <Input
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="Contoh: Pengingat Setoran Hafalan"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">Target Penerima</Label>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as TargetType)}
                    className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
                  >
                    <option value="all">Semua User (Wali &amp; Guru)</option>
                    <option value="parent">Semua Wali Santri</option>
                    <option value="teacher">Semua Guru</option>
                    <option value="specific">Pilih User Tertentu</option>
                  </select>
                </div>
              </div>

              {targetType === 'specific' && (
                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#5A29D6]" />
                      Pilih User ({selectedUsernames.length} dipilih)
                    </span>
                    {selectedUsernames.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedUsernames([])}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset Pilihan
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Cari nama wali / santri / guru / NIS..."
                      className="pl-8 h-9 text-xs"
                    />
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
                    {filteredRecipients.map((r) => {
                      const picked = selectedUsernames.includes(r.username);
                      return (
                        <button
                          key={`${r.role}_${r.username}`}
                          type="button"
                          onClick={() => toggleRecipient(r.username)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                            picked ? 'bg-violet-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{r.label}</p>
                            {r.subLabel && (
                              <p className="text-[10px] text-slate-400 truncate">{r.subLabel}</p>
                            )}
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              picked
                                ? 'bg-[#5A29D6] border-[#5A29D6] text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {picked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Isi Pesan Notifikasi *</Label>
                <textarea
                  rows={2}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Tulis isi pesan notifikasi yang muncul di HP penerima..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                />
              </div>

              {/* Schedule Options */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">Waktu Pengiriman</Label>
                  <select
                    value={scheduleMode}
                    onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}
                    className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
                  >
                    <option value="now">Sekali Kirim Sekarang</option>
                    <option value="once_scheduled">Terjadwal (Tanggal &amp; Jam)</option>
                    <option value="daily">Berulang Setiap Hari</option>
                    <option value="weekly">Berulang Setiap Minggu</option>
                    <option value="monthly">Berulang Setiap Bulan</option>
                  </select>
                </div>

                {scheduleMode === 'once_scheduled' && (
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Tanggal Kirim</Label>
                    <Input
                      type="date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="bg-white"
                    />
                  </div>
                )}

                {scheduleMode === 'weekly' && (
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Pilih Hari</Label>
                    <select
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
                    >
                      {DAY_NAMES.map((d, idx) => (
                        <option key={d} value={idx}>
                          Setiap {d}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {scheduleMode === 'monthly' && (
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Tanggal Setiap Bulan</Label>
                    <Input
                      type="number"
                      min={1}
                      max={31}
                      value={dayOfMonth}
                      onChange={(e) => setDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                      className="bg-white"
                    />
                  </div>
                )}

                {scheduleMode !== 'now' && (
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Jam Kirim (WIB)</Label>
                    <Input
                      type="time"
                      value={timeWib}
                      onChange={(e) => setTimeWib(e.target.value)}
                      className="bg-white"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={submittingNotif}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  {submittingNotif ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : scheduleMode === 'now' ? (
                    <Send className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                  {scheduleMode === 'now' ? 'Kirim Notifikasi Sekarang' : 'Simpan Jadwal Notifikasi'}
                </Button>
              </div>
            </form>

            {schedules.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Daftar Notifikasi Terjadwal &amp; Berulang ({schedules.length})
                </p>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {schedules.map((s) => (
                    <div
                      key={s.id}
                      className={`p-3 rounded-2xl border flex items-start justify-between gap-3 ${
                        s.active
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-slate-50 border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              s.active
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {s.active ? 'Aktif' : 'Nonaktif / Selesai'}
                          </span>
                          <span className="text-[10px] font-bold bg-violet-100 text-[#5A29D6] px-2 py-0.5 rounded-full">
                            {formatTargetLabel(s)}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            &bull; {formatScheduleLabel(s)}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold text-slate-900 mt-1">{s.title}</p>
                        <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-wrap">{s.body}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleScheduleActive(s)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#5A29D6] hover:bg-white cursor-pointer"
                          title={s.active ? 'Nonaktifkan sementara' : 'Aktifkan kembali'}
                        >
                          {s.active ? (
                            <PauseCircle className="w-4 h-4 text-amber-600" />
                          ) : (
                            <PlayCircle className="w-4 h-4 text-emerald-600" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSchedule(s)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
                          title="Hapus jadwal"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
