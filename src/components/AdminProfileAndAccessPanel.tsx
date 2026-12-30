import { useEffect, useState } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import ImageCropper from '@/components/ImageCropper';
import { invalidateChatAvatarCache } from '@/components/ChatAvatar';
import {
  ADMIN_FEATURE_DEFS,
  ALL_ADMIN_FEATURE_PATHS,
  isDeveloperAccount,
} from '@/lib/adminPermissions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  CheckCircle2,
  Loader2,
  Save,
  ShieldCheck,
  Upload,
  UserCircle,
} from '@/components/VadivamIcons';

interface AdminDocItem {
  id: string;
  username: string;
  displayName?: string;
  photoUrl?: string;
  isActive?: boolean;
  allowedFeatures?: string[] | null;
}

export default function AdminProfileAndAccessPanel({
  adminsList,
}: {
  adminsList: AdminDocItem[];
}) {
  const { userData, updateAccountDisplayName } = useAuthStore();
  const { showAlert } = useAlertConfirm();

  const currentUsername = userData?.username || '';
  const isDev = isDeveloperAccount(currentUsername);

  // ── 1. Admin Profile (Display Name & Avatar) ────────────────────────────
  const [displayName, setDisplayName] = useState(userData?.displayName || currentUsername);
  const [photoUrl, setPhotoUrl] = useState('');
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!currentUsername) return;
    getDoc(doc(db, 'users', currentUsername))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setDisplayName(String(d.displayName || d.name || currentUsername));
          setPhotoUrl(String(d.photoUrl || ''));
        }
      })
      .catch(() => {});
  }, [currentUsername]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      await showAlert('Format Tidak Valid', 'Harap pilih file gambar (JPG/PNG/WebP).', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropImageSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCroppedPhoto = async (croppedFile: File) => {
    setCropImageSrc(null);
    setUploadingPhoto(true);
    try {
      const url = await uploadFileToCloudinary(croppedFile, 'image');
      setPhotoUrl(url);
    } catch {
      await showAlert('Gagal Upload', 'Tidak dapat mengunggah foto profil admin.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUsername) return;
    const cleaned = displayName.trim() || currentUsername;
    setSavingProfile(true);
    try {
      await updateDoc(doc(db, 'users', currentUsername), {
        displayName: cleaned,
        photoUrl: photoUrl || '',
      });
      updateAccountDisplayName(currentUsername, cleaned);
      invalidateChatAvatarCache();
      await showAlert('Sukses', 'Nama dan avatar admin berhasil diperbarui.', 'success');
    } catch {
      await showAlert('Kesalahan', 'Gagal memperbarui profil admin.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  // ── 2. Developer Access Control for Other Admins ─────────────────────────
  const otherAdmins = adminsList.filter((a) => !isDeveloperAccount(a.username));
  const [selectedAdminId, setSelectedAdminId] = useState<string>('');
  const [selectedPaths, setSelectedPaths] = useState<string[]>(ALL_ADMIN_FEATURE_PATHS);
  const [savingAcl, setSavingAcl] = useState(false);

  useEffect(() => {
    if (!isDev || otherAdmins.length === 0) return;
    const targetId = selectedAdminId || otherAdmins[0].id;
    if (!selectedAdminId) setSelectedAdminId(targetId);
    const adm = otherAdmins.find((a) => a.id === targetId);
    if (adm) {
      setSelectedPaths(
        Array.isArray(adm.allowedFeatures) ? adm.allowedFeatures : ALL_ADMIN_FEATURE_PATHS
      );
    }
  }, [isDev, selectedAdminId, adminsList]);

  const toggleFeature = (path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleSaveAcl = async () => {
    if (!isDev || !selectedAdminId) return;
    setSavingAcl(true);
    try {
      await updateDoc(doc(db, 'users', selectedAdminId), {
        allowedFeatures: selectedPaths,
      });
      await showAlert(
        'Akses Diperbarui',
        `Hak akses fitur untuk admin "${selectedAdminId}" berhasil disimpan.`,
        'success'
      );
    } catch {
      await showAlert('Kesalahan', 'Gagal menyimpan hak akses admin.', 'error');
    } finally {
      setSavingAcl(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin Profile & Avatar Card */}
      <Card className="shadow-soft bg-white rounded-3xl overflow-hidden border-0">
        <CardHeader className="bg-slate-50/70 border-b border-gray-100 p-5 sm:p-6">
          <CardTitle className="text-base font-extrabold text-[#2E0B85] flex items-center gap-2">
            <UserCircle className="w-5 h-5 text-[#5A29D6]" />
            Profil &amp; Avatar Admin
          </CardTitle>
          <p className="text-xs text-slate-500 mt-0.5">
            Nama dan foto profil ini akan tampil di Sidebar, Chat Grup, dan Notifikasi Pesan.
          </p>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          <form onSubmit={handleSaveProfile} className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="flex items-center gap-4 shrink-0">
              <div className="w-16 h-16 rounded-full overflow-hidden border-4 border-purple-200 bg-purple-50 flex items-center justify-center shadow-sm">
                {photoUrl ? (
                  <img src={photoUrl} alt={displayName} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xl font-black text-[#5A29D6]">
                    {(displayName || 'A').charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-avatar-upload"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-100 hover:bg-purple-200 text-[#5A29D6] text-xs font-extrabold cursor-pointer transition"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingPhoto ? 'Mengunggah...' : 'Ganti Avatar'}
                </label>
                <input
                  id="admin-avatar-upload"
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="block text-[10px] font-bold text-rose-500 hover:underline cursor-pointer"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 w-full space-y-2">
              <Label htmlFor="adminDisplayName" className="text-xs font-bold text-slate-700">
                Nama Tampilan Admin (@{currentUsername})
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="adminDisplayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Contoh: Admin TPQ / Ust. Ahmad"
                  className="rounded-xl border-gray-200 flex-1"
                />
                <Button
                  type="submit"
                  disabled={savingProfile || uploadingPhoto}
                  className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl font-bold px-5 cursor-pointer shrink-0"
                >
                  {savingProfile ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  ) : (
                    <Save className="w-4 h-4 mr-1.5" />
                  )}
                  Simpan Profil
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Developer-Only Feature Access Control for Other Admins */}
      {isDev && (
        <Card className="shadow-soft bg-white rounded-3xl overflow-hidden border-0 border-l-4 border-l-purple-600">
          <CardHeader className="bg-purple-50/60 border-b border-purple-100 p-5 sm:p-6">
            <CardTitle className="text-base font-extrabold text-[#2E0B85] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#5A29D6]" />
              Pengaturan Akses Fitur Admin (Khusus Developer)
            </CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Tentukan fitur apa saja yang boleh diakses oleh setiap akun Admin selain Developer Utama.
            </p>
          </CardHeader>
          <CardContent className="p-5 sm:p-6 space-y-4">
            {otherAdmins.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">
                Belum ada akun admin lain selain Developer Utama.
              </p>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 flex-1 max-w-xs">
                    <Label className="text-xs font-bold text-slate-700">Pilih Akun Admin</Label>
                    <select
                      value={selectedAdminId}
                      onChange={(e) => setSelectedAdminId(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30"
                    >
                      {otherAdmins.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.displayName ? `${a.displayName} (@${a.username})` : `@${a.username}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPaths(ALL_ADMIN_FEATURE_PATHS)}
                      className="px-3 py-1.5 rounded-xl bg-purple-50 text-[#5A29D6] text-[11px] font-extrabold cursor-pointer hover:bg-purple-100"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPaths([])}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-extrabold cursor-pointer hover:bg-slate-200"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {ADMIN_FEATURE_DEFS.map((feat) => {
                    const checked = selectedPaths.includes(feat.path);
                    return (
                      <button
                        key={feat.path}
                        type="button"
                        onClick={() => toggleFeature(feat.path)}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border-2 text-left transition cursor-pointer ${
                          checked
                            ? 'bg-purple-50/80 border-[#5A29D6] text-[#2E0B85]'
                            : 'bg-slate-50/70 border-slate-100 text-slate-500 hover:border-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold truncate">{feat.label}</p>
                          <p className="text-[9px] font-bold uppercase tracking-wider opacity-70">
                            {feat.group}
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                            checked ? 'bg-[#5A29D6] text-white' : 'bg-slate-200 text-transparent'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="button"
                    disabled={savingAcl}
                    onClick={handleSaveAcl}
                    className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl font-bold px-5 cursor-pointer"
                  >
                    {savingAcl ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    ) : (
                      <Save className="w-4 h-4 mr-1.5" />
                    )}
                    Simpan Hak Akses
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {cropImageSrc && (
        <ImageCropper
          imageSrc={cropImageSrc}
          onCrop={handleCroppedPhoto}
          onCancel={() => setCropImageSrc(null)}
        />
      )}
    </div>
  );
}
