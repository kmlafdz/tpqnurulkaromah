import React, { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import {
  BOT_AVATAR_URL,
  BOT_SENDER_NAME,
  DEFAULT_BAD_WORDS,
  getLocalDateKey,
  getMuteStatus,
  unmuteChatUser,
  type ChatModerationConfig,
  type UserModerationRecord,
} from '@/lib/chatModeration';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, CheckCircle2, RefreshCw } from '@/components/VadivamIcons';

export default function ChatModerationPanel() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const [config, setConfig] = useState<ChatModerationConfig>({ enabled: true, customWords: [] });
  const [records, setRecords] = useState<UserModerationRecord[]>([]);
  const [newWord, setNewWord] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsubCfg = onSnapshot(doc(db, 'settings', 'chat_moderation'), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setConfig({
          enabled: d.enabled !== false,
          customWords: Array.isArray(d.customWords) ? d.customWords : [],
          updatedAt: d.updatedAt,
        });
      }
    });

    const unsubRecs = onSnapshot(collection(db, 'chat_moderation'), (snap) => {
      const today = getLocalDateKey();
      const list: UserModerationRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as UserModerationRecord;
        const mute = getMuteStatus(data);
        const hasTodayStrikes = data.date === today && (data.strikeCount || 0) > 0;
        if (mute.isMuted || hasTodayStrikes) {
          list.push(data);
        }
      });
      list.sort((a, b) => (b.lastViolationAt || '').localeCompare(a.lastViolationAt || ''));
      setRecords(list);
    });

    return () => {
      unsubCfg();
      unsubRecs();
    };
  }, []);

  const saveConfig = async (next: ChatModerationConfig) => {
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'settings', 'chat_moderation'),
        {
          enabled: next.enabled,
          customWords: next.customWords,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch {
      showAlert('Gagal', 'Tidak dapat menyimpan pengaturan Bot Moderasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = () => {
    void saveConfig({ ...config, enabled: !config.enabled });
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newWord.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleaned.length < 2) return;
    if (config.customWords.includes(cleaned) || DEFAULT_BAD_WORDS.includes(cleaned)) {
      showAlert('Sudah Terdaftar', `Kata "${cleaned}" sudah ada di daftar filter Bot.`, 'info');
      setNewWord('');
      return;
    }
    const nextWords = [...config.customWords, cleaned];
    setNewWord('');
    await saveConfig({ ...config, customWords: nextWords });
  };

  const handleRemoveWord = async (word: string) => {
    const nextWords = config.customWords.filter((w) => w !== word);
    await saveConfig({ ...config, customWords: nextWords });
  };

  const handleUnmute = async (rec: UserModerationRecord) => {
    const ok = await showConfirm(
      'Lepas Mute / Reset Pelanggaran?',
      `Lepas status mute & reset pelanggaran hari ini untuk ${rec.displayName} (${rec.username})?`,
      { confirmText: 'Ya, Unmute' }
    );
    if (!ok) return;
    try {
      const actor = userData?.username ? `${userData.username} (Admin)` : 'Admin';
      await unmuteChatUser(rec.username, actor);
      await showAlert('Berhasil', `${rec.displayName} sudah di-unmute.`, 'success');
    } catch {
      await showAlert('Gagal', 'Gagal melepas mute pengguna.', 'error');
    }
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-purple-100 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-purple-200 shrink-0 shadow-xs">
            <img
              src={BOT_AVATAR_URL}
              alt={BOT_SENDER_NAME}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h3 className="text-base font-black text-[#2E0B85]">
              Nurul — Asisten Moderasi Chat (Filter Kata Kasar &amp; Mute 5 Jam)
            </h3>
            <p className="text-xs text-slate-500">
              Menyortir kata kasar otomatis di Grup TPQ &amp; Grup Kelas Santri (Wali &amp; Santri). 3× dalam 1 hari = mute 5 jam.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleToggleEnabled}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
            config.enabled
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
          }`}
        >
          {config.enabled ? '✓ Bot Aktif' : 'Bot Nonaktif'}
        </button>
      </div>

      {/* Custom Bad Words Management */}
      <div className="space-y-3">
        <div>
          <p className="text-xs font-extrabold text-slate-800">
            Daftar Kata Kasar Tambahan ({config.customWords.length} kata kustom + {DEFAULT_BAD_WORDS.length} bawaan)
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Tambahkan kata khusus yang ingin diblokir selain kamus bawaan sistem.
          </p>
        </div>

        <form onSubmit={handleAddWord} className="flex gap-2">
          <Input
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            placeholder="Ketik kata kasar tambahan..."
            className="rounded-xl text-xs"
          />
          <Button
            type="submit"
            disabled={saving || newWord.trim().length < 2}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white rounded-xl text-xs font-bold px-4 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 mr-1" /> Tambah
          </Button>
        </form>

        {config.customWords.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {config.customWords.map((word) => (
              <span
                key={word}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold"
              >
                <span>{word}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveWord(word)}
                  className="hover:text-rose-900 cursor-pointer"
                  title="Hapus kata"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Active Mutes & Today's Violations */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <p className="text-xs font-extrabold text-slate-800">
          Daftar Pengguna Ter-mute &amp; Pelanggaran Hari Ini ({records.length})
        </p>

        {records.length === 0 ? (
          <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 text-center flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>Belum ada pelanggaran atau akun ter-mute hari ini.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {records.map((rec) => {
              const mute = getMuteStatus(rec);
              return (
                <div
                  key={rec.username}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    mute.isMuted
                      ? 'bg-amber-50/80 border-amber-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {rec.displayName}
                      </p>
                      <span className="text-[10px] font-mono text-slate-500">@{rec.username}</span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          mute.isMuted
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {mute.isMuted
                          ? `Mute s/d ${mute.untilTimeLabel}`
                          : `Peringatan ${rec.strikeCount}/3`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Ruang terakhir: {rec.lastRoom || 'Grup Chat'}
                      {mute.isMuted ? ` • Sisa ${mute.remainingLabel}` : ''}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleUnmute(rec)}
                    className="rounded-xl text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                    {mute.isMuted ? 'Unmute' : 'Reset'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
