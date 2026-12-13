import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Upload, User, BookOpen, MapPin, Phone, Award, LogOut, UserCircle } from '@/components/VadivamIcons';
import ImageCropper from '@/components/ImageCropper';
import { useAlertConfirm } from '@/components/AlertConfirm';
import IDCard from '@/components/IDCard';
import AccountSwitcher from '@/components/AccountSwitcher';
import AppInfoCard from '@/components/AppInfoCard';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import { getHomePathForRole } from '@/lib/authHelper';
import { isNativeApp } from '@/lib/platform';

export default function Profil() {
  const { userData, logout } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const [teacherData, setTeacherData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);

  // Listen to profile data in real-time
  useEffect(() => {
    if (!userData?.username) return;

    const unsubscribe = onSnapshot(
      doc(db, 'teachers', userData.username),
      (docSnap) => {
        if (docSnap.exists()) {
          setTeacherData(docSnap.data());
        }
        setLoading(false);
      },
      (error) => {
        console.error('Error fetching teacher profile:', error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [userData]);

  const getFriendlyClassName = (name: string) => {
    switch (name) {
      case 'KELAS A': return 'Kelas A (Sore)';
      case 'KELAS B': return 'Kelas B (Sore)';
      case 'KELAS C': return 'Kelas C (Sore)';
      case 'KELAS D': return 'Kelas D (Malam)';
      case 'KELAS E': return 'Kelas E (Malam)';
      default: return name;
    }
  };

  const uploadToCloudinary = (file: File): Promise<string> => uploadFileToCloudinary(file, 'image');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        setTempImageSrc(reader.result as string);
        setShowCropper(true);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = async (croppedFile: File) => {
    if (!userData?.username) {
      await showAlert('Peringatan', 'Sesi login telah berakhir. Silakan login kembali.', 'warning');
      return;
    }
    setShowCropper(false);
    setUploading(true);
    try {
      const photoUrl = await uploadToCloudinary(croppedFile);
      const teacherRef = doc(db, 'teachers', userData.username);
      await updateDoc(teacherRef, { photoUrl });
      await showAlert('Sukses', 'Foto profil berhasil diperbarui!', 'success');
    } catch (err: any) {
      console.error('Failed to upload/update photo:', err);
      await showAlert('Kesalahan', `Gagal memperbarui foto profil: ${err.message || err}`, 'error');
    } finally {
      setUploading(false);
      setTempImageSrc(null);
    }
  };

  const handleCropCancel = () => {
    setShowCropper(false);
    setTempImageSrc(null);
  };

  const handleLogout = async () => {
    const ok = await showConfirm(
      'Konfirmasi Keluar',
      'Apakah Anda yakin ingin keluar dari aplikasi?',
      { confirmText: 'Keluar', isDestructive: true }
    );
    if (ok) {
      const nextActive = logout();
      if (nextActive) {
        navigate(getHomePathForRole(nextActive.role), { replace: true });
      } else {
        navigate(isNativeApp() ? '/login' : '/', { replace: true });
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 rounded-full border-4 border-purple-200 border-t-[#7C3AED] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen md:min-h-0 bg-gray-50 md:bg-transparent space-y-5 md:space-y-6">
      {/* ── MOBILE PURPLE HERO HEADER (Matching ParentProfil Theme) ── */}
      <div className="md:hidden">
        <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 pt-notch pb-20">
          <h1 className="text-xl font-black text-white">Profil Pengajar</h1>
          <p className="text-purple-200 text-xs mt-1">Data akun, foto profil &amp; ID Card digital Anda</p>
        </div>

        <div className="px-4 -mt-14 space-y-4 pb-6">
          {/* Avatar & Upload Card */}
          <div className="bg-white rounded-3xl shadow-xl shadow-purple-900/10 p-6 border border-gray-100 text-center">
            <div className="relative w-24 h-24 rounded-full mx-auto mb-3.5 overflow-hidden ring-4 ring-purple-100 bg-purple-50 flex items-center justify-center shadow-sm">
              {teacherData?.photoUrl ? (
                <img
                  src={teacherData.photoUrl}
                  alt={teacherData.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-3xl font-black text-[#5A29D6]">
                  {(teacherData?.name || userData?.username || 'G').charAt(0).toUpperCase()}
                </span>
              )}
              {uploading && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[10px] font-bold">
                  Uploading...
                </div>
              )}
            </div>
            <h2 className="text-lg font-black text-gray-900">{teacherData?.name || 'Nama Guru'}</h2>
            <p className="text-xs font-mono text-gray-400 mt-0.5">NIP: {userData?.username}</p>
            <span className="inline-block mt-2 bg-purple-100 text-[#5A29D6] text-[11px] font-bold px-3 py-1 rounded-full">
              {teacherData?.className ? getFriendlyClassName(teacherData.className) : 'Pengajar TPQ'}
            </span>

            <div className="mt-4">
              <label
                htmlFor="profile-photo-input-mobile"
                className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white text-xs font-bold rounded-xl cursor-pointer hover:opacity-90 active:scale-95 transition-all shadow-md shadow-purple-900/20"
              >
                <Upload className="w-3.5 h-3.5" /> Ubah Foto Profil
              </label>
              <input
                id="profile-photo-input-mobile"
                type="file"
                accept="image/png, image/jpeg"
                className="hidden"
                onChange={handleFileChange}
                disabled={uploading}
              />
              <p className="text-[10px] text-gray-400 mt-1.5">Format JPG/PNG. Maksimal 2MB.</p>
            </div>
          </div>

          {/* Data Pribadi Card */}
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
              <UserCircle className="w-4 h-4 text-[#5A29D6]" />
              <h3 className="text-sm font-black text-gray-800">Data Pribadi</h3>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-purple-400" /> Nama Lengkap
                </span>
                <span className="font-bold text-gray-800 text-right">{teacherData?.name || '-'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-purple-400" /> Kelas Diampu
                </span>
                <span className="font-bold text-gray-800 text-right">
                  {teacherData?.className ? getFriendlyClassName(teacherData.className) : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-purple-400" /> WhatsApp
                </span>
                <span className="font-bold text-gray-800 text-right">{teacherData?.whatsapp || '-'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-purple-400" /> Tanggal Lahir
                </span>
                <span className="font-bold text-gray-800 text-right">{teacherData?.birthDate || '-'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-purple-400" /> Jenis Kelamin
                </span>
                <span className="font-bold text-gray-800 text-right">
                  {teacherData?.gender === 'L' ? 'Laki-laki' : teacherData?.gender === 'P' ? 'Perempuan' : '-'}
                </span>
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-1 text-xs">
                <span className="text-gray-400 font-semibold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-purple-400" /> Alamat Domisili
                </span>
                <p className="font-bold text-gray-800 leading-relaxed">{teacherData?.address || '-'}</p>
              </div>
            </div>
          </div>

          {/* ID Card Digital */}
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#5A29D6]" />
              <h3 className="text-sm font-black text-gray-800">ID Card Digital</h3>
            </div>
            <div className="flex justify-center">
              {teacherData && userData && (
                <IDCard
                  id={userData.username}
                  name={teacherData.name}
                  role="GURU"
                  subText={`Kelas: ${getFriendlyClassName(teacherData.className)}`}
                  photoUrl={teacherData.photoUrl}
                />
              )}
            </div>
          </div>

          {/* Multi-Account & Logout */}
          <AccountSwitcher variant="card" />

          <AppInfoCard />

          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col items-center">
            <p className="text-xs text-gray-400 mb-3 text-center">Ingin keluar dari Portal Guru?</p>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-11 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-100"
            >
              <LogOut className="w-4 h-4" />
              Keluar dari Akun
            </button>
          </div>
        </div>
      </div>

      {/* ── DESKTOP VIEW (Unified Purple Theme) ── */}
      <div className="hidden md:block space-y-6">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Profil Pengajar</h2>
          <p className="text-muted-foreground mt-1 font-medium">Kelola foto profil dan lihat ID Card digital Anda.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="shadow-soft bg-white border-0 rounded-3xl">
              <CardHeader className="border-b border-gray-100 pb-4">
                <CardTitle className="text-[#2E0B85]">Data Pribadi</CardTitle>
                <CardDescription>Informasi akun pengajar terdaftar Anda.</CardDescription>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 border-b border-gray-100">
                  <div className="relative group w-28 h-28 rounded-full overflow-hidden border-4 border-[#5A29D6]/20 shadow-md">
                    {teacherData?.photoUrl ? (
                      <img
                        src={teacherData.photoUrl}
                        alt={teacherData.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-purple-50 text-[#5A29D6] flex items-center justify-center text-3xl font-black">
                        {(teacherData?.name || userData?.username || 'G').charAt(0)}
                      </div>
                    )}
                    {uploading && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[10px] font-semibold">
                        Uploading...
                      </div>
                    )}
                  </div>

                  <div className="flex-1 text-center sm:text-left space-y-3">
                    <div>
                      <h4 className="font-extrabold text-lg text-slate-800">{teacherData?.name || 'Nama Guru'}</h4>
                      <p className="text-sm text-muted-foreground font-mono">NIP: {userData?.username}</p>
                    </div>

                    <div>
                      <label
                        htmlFor="profile-photo-input"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white text-sm font-bold rounded-xl cursor-pointer hover:opacity-90 transition-all shadow-sm"
                      >
                        <Upload className="w-4 h-4" /> Ubah Foto Profil
                      </label>
                      <input
                        id="profile-photo-input"
                        type="file"
                        accept="image/png, image/jpeg"
                        className="hidden"
                        onChange={handleFileChange}
                        disabled={uploading}
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">Format JPG/PNG. Maksimal ukuran file 2MB.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <User className="w-3.5 h-3.5 text-[#5A29D6]" /> Nama Lengkap
                    </span>
                    <p className="text-sm font-bold text-foreground">{teacherData?.name || '-'}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <BookOpen className="w-3.5 h-3.5 text-[#5A29D6]" /> Kelas Diampu
                    </span>
                    <p className="text-sm font-bold text-foreground">
                      {teacherData?.className ? getFriendlyClassName(teacherData.className) : '-'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <Phone className="w-3.5 h-3.5 text-[#5A29D6]" /> Nomor WhatsApp
                    </span>
                    <p className="text-sm font-bold text-foreground">{teacherData?.whatsapp || '-'}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <Award className="w-3.5 h-3.5 text-[#5A29D6]" /> Tanggal Lahir
                    </span>
                    <p className="text-sm font-bold text-foreground">{teacherData?.birthDate || '-'}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <User className="w-3.5 h-3.5 text-[#5A29D6]" /> Jenis Kelamin
                    </span>
                    <p className="text-sm font-bold text-foreground">
                      {teacherData?.gender === 'L' ? 'Laki-laki' : teacherData?.gender === 'P' ? 'Perempuan' : '-'}
                    </p>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-[#5A29D6]" /> Alamat Domisili
                    </span>
                    <p className="text-sm font-bold text-foreground leading-relaxed">{teacherData?.address || '-'}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card className="shadow-soft bg-white border-0 rounded-3xl">
              <CardHeader>
                <CardTitle className="text-[#2E0B85]">ID Card Digital</CardTitle>
                <CardDescription>Preview kartu pengajar resmi Anda.</CardDescription>
              </CardHeader>
              <CardContent className="flex justify-center pb-6">
                {teacherData && userData && (
                  <IDCard
                    id={userData.username}
                    name={teacherData.name}
                    role="GURU"
                    subText={`Kelas: ${getFriendlyClassName(teacherData.className)}`}
                    photoUrl={teacherData.photoUrl}
                  />
                )}
              </CardContent>
            </Card>

            <AppInfoCard />
          </div>
        </div>
      </div>

      {showCropper && tempImageSrc && (
        <ImageCropper
          imageSrc={tempImageSrc}
          onCrop={handleCropComplete}
          onCancel={handleCropCancel}
        />
      )}
    </div>
  );
}
