import { useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ModalPortal from '@/components/ModalPortal';
import { Loader2, MapPin, Save } from '@/components/VadivamIcons';

interface BirthPlacePromptModalProps {
  studentNis: string;
}

/**
 * One-time prompt for active Parent / Student accounts whose student document
 * does not yet have a `birthPlace` (Tempat Lahir). Saves directly to `students/{nis}`.
 */
export default function BirthPlacePromptModal({ studentNis }: BirthPlacePromptModalProps) {
  const [needsBirthPlace, setNeedsBirthPlace] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentNis) return;
    const unsub = onSnapshot(
      doc(db, 'students', studentNis),
      (snap) => {
        if (!snap.exists()) {
          setNeedsBirthPlace(false);
          return;
        }
        const d = snap.data();
        const existing = String(d.birthPlace || '').trim();
        setStudentName(String(d.name || ''));
        setNeedsBirthPlace(d.isActive !== false && !existing);
      },
      () => {}
    );
    return () => unsub();
  }, [studentNis]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = birthPlace.trim().toUpperCase();
    if (cleaned.length < 2) {
      setError('Mohon isi nama kota/kabupaten tempat lahir minimal 2 huruf.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateDoc(doc(db, 'students', studentNis), {
        birthPlace: cleaned,
      });
      setNeedsBirthPlace(false);
    } catch {
      setError('Gagal menyimpan tempat lahir. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  if (!needsBirthPlace) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-purple-100 space-y-4"
        >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-purple-100 text-[#5A29D6] flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900">Lengkapi Tempat Lahir</h3>
            <p className="text-xs text-slate-500">
              Data identitas untuk <strong>{studentName || studentNis}</strong>
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed bg-purple-50/70 border border-purple-100 rounded-2xl p-3">
          Mohon lengkapi informasi <strong>Tempat Lahir</strong> santri terlebih dahulu untuk
          kelengkapan data administrasi dan rapot TPQ Nurul Karomah.
        </p>

        <form onSubmit={handleSave} className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700 block">
              Tempat Lahir (Kota / Kabupaten)
            </label>
            <input
              type="text"
              required
              autoFocus
              value={birthPlace}
              onChange={(e) => setBirthPlace(e.target.value.toUpperCase())}
              placeholder="Contoh: BEKASI / JAKARTA"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30"
            />
            {error && <p className="text-[11px] font-bold text-rose-600">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-black text-xs sm:text-sm shadow-lg shadow-purple-500/20 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Menyimpan...' : 'Simpan Tempat Lahir'}
          </button>
        </form>
        </div>
      </div>
    </ModalPortal>
  );
}
